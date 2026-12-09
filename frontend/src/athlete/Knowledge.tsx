// Coach only: what the AI is allowed to know.
//   To review — research, YouTube videos and web trends the scan found (pending)
//   Approved  — what the AI uses for every athlete
//   Drills    — the PROVEN drill library guides (dose by stage, evidence) to approve
//   Add link  — Instagram / YouTube / article + your note → approved knowledge

import { useCallback, useEffect, useState } from 'react';
import { sb } from '../proven/cloud';
import { DrillMap, GroupTiles, groupsFor, mapForFaults } from '../proven/testMaps';
import type { Me } from './api';
import { FAULT_MUSCLES } from './muscles';
import { Btn, Card, Label, Segmented } from './ui';
import { DrillLink } from './DrillCard';

interface K { id: string; kind: string; title: string; url: string | null; source: string | null; published_at: string | null; summary: string | null; takeaway: string | null;
  method_tags: string[]; fault_keys: string[]; evidence_level: string | null; youth_safe: boolean | null; metrics: Record<string, number> | null; status: string; coach_note: string | null }
interface G { exercise_library_id: string; fault_keys: string[]; methods: string[]; doses: Record<string, string> | null; mistakes: string[]; progression: string | null; regression: string | null;
  safety: string | null; evidence: { finding: string; source: string; url: string }[] | null; status: string; exercise_library: { name: string; category: string; cue: string | null; instructions: string | null } | null }

const KIND_ICON: Record<string, string> = { research: '📄', youtube: '▶', web: '🌐', instagram: '◎', coach_note: '✎' };
const LEVEL: Record<string, [string, string]> = {
  meta_analysis: ['Meta-analysis', '#2D7BFF'], rct: ['Trial', '#2D7BFF'], study: ['Study', '#00E5FF'],
  expert: ['Expert', '#FFB066'], practice: ['Practice', '#a1a1aa'], social: ['Social', '#FF7A00'],
};

async function invoke(body: Record<string, unknown>) {
  if (!sb) throw new Error('Not connected');
  const { data, error } = await sb.functions.invoke('proven-research', { body });
  if (error) {
    let msg = error.message;
    try { const ctx = (error as { context?: Response }).context; if (ctx) msg = (await ctx.json()).error ?? msg; } catch { /* keep */ }
    throw new Error(msg);
  }
  return data;
}

export function Knowledge({ me }: { me: Me }) {
  const [tab, setTab] = useState<'review' | 'approved' | 'drills' | 'add'>('review');
  const [items, setItems] = useState<K[] | null>(null);
  const [guides, setGuides] = useState<G[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [fault, setFault] = useState<string>('all');
  const [muscles, setMuscles] = useState<Record<string, { target: string[]; support: string[] }>>({});

  const load = useCallback(async () => {
    if (!sb) return;
    setMsg(null);
    if (tab === 'drills') {
      const { data, error } = await sb.from('proven_drill_guides').select('exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, status, exercise_library(name, category, cue, instructions)').neq('status', 'retired');
      if (error) setMsg(error.message);
      setGuides(((data ?? []) as unknown as G[]).sort((a, b) => (a.exercise_library?.name ?? '').localeCompare(b.exercise_library?.name ?? '')));
      const ids = ((data ?? []) as unknown as G[]).map((g) => g.exercise_library_id);
      if (ids.length) {
        const { data: mus } = await sb.from('proven_exercise_muscles').select('exercise_library_id, muscle_key, role').in('exercise_library_id', ids);
        const by: Record<string, { target: string[]; support: string[] }> = {};
        for (const m of (mus ?? []) as { exercise_library_id: string; muscle_key: string; role: string }[]) {
          const b = (by[m.exercise_library_id] ??= { target: [], support: [] });
          (m.role === 'primary' ? b.target : b.support).push(m.muscle_key);
        }
        setMuscles(by);
      }
    } else if (tab !== 'add') {
      const { data, error } = await sb.from('proven_knowledge').select('*').eq('status', tab === 'review' ? 'pending' : 'approved').order('created_at', { ascending: false }).limit(100);
      if (error) setMsg(error.message);
      setItems((data ?? []) as K[]);
    }
  }, [tab]);
  useEffect(() => { setItems(null); setGuides(null); void load(); }, [load]);

  const scan = async () => {
    setBusy('Scanning research, YouTube and the web… (about a minute)'); setMsg(null);
    try {
      const r = await invoke({ action: 'scan' });
      setMsg(`Found ${r.found}, added ${r.added} new items to review.${r.notes?.length ? ' ' + r.notes.join(' ') : ''}`);
      await load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(null); }
  };
  const review = async (k: K, status: 'approved' | 'rejected') => {
    if (!sb) return;
    const { error } = await sb.from('proven_knowledge').update({ status, reviewed_by: me.profileId, reviewed_at: new Date().toISOString() }).eq('id', k.id);
    if (error) setMsg(error.message); else setItems((xs) => (xs ?? []).filter((x) => x.id !== k.id));
  };
  const approveGuide = async (g: G, status: 'coach_approved' | 'retired') => {
    if (!sb) return;
    const { error } = await sb.from('proven_drill_guides').update({ status, approved_by: me.profileId, approved_at: new Date().toISOString() }).eq('exercise_library_id', g.exercise_library_id);
    if (error) setMsg(error.message); else void load();
  };

  const shown = (items ?? []).filter((k) => fault === 'all' || k.fault_keys.includes(fault));
  const shownG = (guides ?? []).filter((g) => fault === 'all' || g.fault_keys.includes(fault));

  return (
    <div className="flex flex-col gap-3">
      <Segmented value={tab} onChange={setTab} options={[{ id: 'review', label: 'To review' }, { id: 'approved', label: 'Approved' }, { id: 'drills', label: 'Drills' }, { id: 'add', label: 'Add link' }]} />
      {tab !== 'add' && (
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
          {['all', ...Object.keys(FAULT_MUSCLES)].map((f) => (
            <button key={f} type="button" onClick={() => setFault(f)}
              className={`shrink-0 h-8 px-3 rounded-full text-xs border ${fault === f ? 'border-proven text-white bg-proven/20' : 'border-[#1C2A42] text-zinc-400'}`}>
              {f === 'all' ? 'All' : FAULT_MUSCLES[f].name.split(',')[0]}
            </button>
          ))}
        </div>
      )}
      {tab === 'review' && (
        <Card className="flex items-center gap-3">
          <div className="flex-1 text-xs text-zinc-400">Scan the latest research, top YouTube coaching videos and what's trending. Nothing reaches athletes until you approve it.</div>
          <Btn onClick={() => void scan()} disabled={!!busy}>{busy ? 'Scanning…' : 'Scan now'}</Btn>
        </Card>
      )}
      {(busy || msg) && <div className="text-xs text-[#FF9A4A]">{busy ?? msg}</div>}

      {tab === 'add' && <AddLink onDone={(m) => setMsg(m)} />}

      {(tab === 'review' || tab === 'approved') && items === null && <div className="text-sm text-[#8A9AB5]">Loading…</div>}
      {(tab === 'review' || tab === 'approved') && items && !shown.length && <Card className="text-sm text-zinc-400">{tab === 'review' ? 'Nothing to review. Run a scan.' : 'Nothing approved yet.'}</Card>}
      {(tab === 'review' || tab === 'approved') && shown.map((k) => (
        <Card key={k.id} className="flex flex-col gap-1.5">
          <div className="flex items-start gap-2">
            <span className="text-base leading-none mt-0.5">{KIND_ICON[k.kind] ?? '•'}</span>
            <div className="flex-1 min-w-0">
              {k.url ? <a href={k.url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-zinc-100 hover:underline">{k.title}</a> : <div className="text-sm font-semibold">{k.title}</div>}
              <div className="text-[11px] text-[#8A9AB5] truncate">{[k.source, k.published_at, k.metrics?.citations != null ? `${k.metrics.citations} citations` : null, k.metrics?.views ? `${Intl.NumberFormat('en', { notation: 'compact' }).format(k.metrics.views)} views` : null].filter(Boolean).join(' · ')}</div>
            </div>
            {k.evidence_level && LEVEL[k.evidence_level] && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0" style={{ color: LEVEL[k.evidence_level][1], background: `${LEVEL[k.evidence_level][1]}1f` }}>{LEVEL[k.evidence_level][0]}</span>
            )}
          </div>
          {k.summary && <p className="text-xs text-zinc-300">{k.summary}</p>}
          {k.takeaway && <p className="text-xs text-sky-200"><span className="text-[#8A9AB5]">For PROVEN: </span>{k.takeaway}</p>}
          {k.coach_note && <p className="text-xs text-orange-200"><span className="text-[#8A9AB5]">Your note: </span>{k.coach_note}</p>}
          <div className="flex flex-wrap gap-1">
            {k.fault_keys.map((f) => <span key={f} className="text-[10px] px-1.5 py-0.5 rounded-full border border-orange-500/40 text-orange-300">{FAULT_MUSCLES[f]?.name.split(',')[0] ?? f}</span>)}
            {k.method_tags.slice(0, 4).map((m) => <span key={m} className="text-[10px] px-1.5 py-0.5 rounded-full border border-[#2A3A56] text-zinc-400">{m}</span>)}
            {k.youth_safe === false && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-orange-500/15 text-orange-300">Not for youth</span>}
          </div>
          <div className="flex gap-2 mt-1">
            {k.status !== 'approved' && <Btn onClick={() => void review(k, 'approved')} className="h-9 text-xs">Approve</Btn>}
            <Btn kind="ghost" onClick={() => void review(k, 'rejected')} className="h-9 text-xs">{k.status === 'approved' ? 'Remove' : 'Reject'}</Btn>
          </div>
        </Card>
      ))}

      {tab === 'drills' && guides === null && <div className="text-sm text-[#8A9AB5]">Loading…</div>}
      {tab === 'drills' && guides && !shownG.length && <Card className="text-sm text-zinc-400">No drill guides yet. Run the drill-pack SQL.</Card>}
      {tab === 'drills' && shownG.map((g) => (
        <Card key={g.exercise_library_id} className="flex flex-col gap-1.5">
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <DrillLink name={g.exercise_library?.name ?? ''} className="text-sm font-semibold" />
              <div className="text-[11px] text-[#8A9AB5]">{g.exercise_library?.category?.replace(/_/g, ' ')} · {g.methods.join(', ')}</div>
            </div>
            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${g.status === 'coach_approved' ? 'text-[#FF9A4A] bg-proven/15' : 'text-zinc-400 bg-zinc-800'}`}>{g.status === 'coach_approved' ? 'Approved' : 'Draft'}</span>
          </div>
          {g.exercise_library?.cue && <div className="text-xs text-sky-200">“{g.exercise_library.cue}”</div>}
          {(() => { const mp = mapForFaults(g.fault_keys, g.exercise_library?.category ?? ''); return mp ? <DrillMap mapKey={mp.mapKey} phase={mp.phase} /> : null; })()}
          {muscles[g.exercise_library_id] && <GroupTiles groups={groupsFor(muscles[g.exercise_library_id].target, muscles[g.exercise_library_id].support)} />}
          {g.doses && (
            <div className="grid grid-cols-2 gap-1">
              {(['S1', 'S2', 'S3', 'S4'] as const).map((s) => (
                <div key={s} className="rounded bg-[#111E33] px-2 py-1">
                  <div className="text-[9px] text-[#8A9AB5]">{({ S1: 'Youth / new', S2: 'Developing', S3: 'Trained', S4: 'Advanced' } as const)[s]}</div>
                  <div className="text-[11px] text-zinc-200">{g.doses?.[s] ?? '—'}</div>
                </div>
              ))}
            </div>
          )}
          {g.safety && <div className="text-[11px] text-orange-300/90">⚠ {g.safety}</div>}
          {g.evidence?.map((e, i) => (
            <div key={i} className="text-[11px] text-zinc-400">• {e.finding} <a href={e.url} target="_blank" rel="noreferrer" className="text-sky-400">{e.source}</a></div>
          ))}
          <div className="flex gap-2 mt-1">
            {g.status !== 'coach_approved' && <Btn onClick={() => void approveGuide(g, 'coach_approved')} className="h-9 text-xs">Approve drill</Btn>}
            <Btn kind="ghost" onClick={() => void approveGuide(g, 'retired')} className="h-9 text-xs">Retire</Btn>
          </div>
        </Card>
      ))}
    </div>
  );
}

function AddLink({ onDone }: { onDone: (m: string) => void }) {
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try { const r = await invoke({ action: 'add_link', url, note }); onDone(`Added: ${r.item?.title ?? url}`); setUrl(''); setNote(''); }
    catch (e) { onDone((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card className="flex flex-col gap-2">
      <Label>Instagram, YouTube or article link</Label>
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.instagram.com/reel/…" className="h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
      <Label>What should the AI take from it?</Label>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="e.g. Great wicket spacing cue for youth: 'step over, not up'. Use for overstriders."
        className="rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 py-2 text-sm" />
      <div className="text-[11px] text-[#8A9AB5]">Instagram posts can't be read by the AI, so your note is what it learns. YouTube and articles are summarized automatically.</div>
      <Btn onClick={() => void add()} disabled={busy || !/^https?:\/\//.test(url)}>{busy ? 'Adding…' : 'Add to PROVEN knowledge'}</Btn>
    </Card>
  );
}
