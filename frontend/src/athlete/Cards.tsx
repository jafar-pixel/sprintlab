// AI cards for the athlete: Workout cards (one per drill) and Training guides
// (one per limiter). Each explains WHY, WHAT and HOW on the sprinter muscle map.

import { useEffect, useState } from 'react';
import { sb } from '../proven/cloud';
import { MuscleMap } from './MuscleMap';
import { DrillMap, GroupTiles, groupsFor } from '../proven/testMaps';
import { FAULT_MUSCLES } from './muscles';
import { Card, Label } from './ui';

export interface AICard {
  key: string; kind: 'workout' | 'guide'; ref: string; title: string; subtitle: string; fault_key: string | null;
  why: string; what: string; how: string[]; cues: string[]; mistakes?: string[]; feel?: string; progression?: string; check?: string;
  target_muscles: string[]; support_muscles: string[];
  drills?: string[]; sources?: { title: string; url?: string }[];
  map_key?: string | null; map_phase?: string | null;
  /** Artwork set for the athlete (from the athlete context). */
  art?: 'female' | 'male' | null;
}

type Req = ({ kind: 'workout'; week: number; sessionKey: string; session: { title: string; blocks: { name: string; dose?: string; note?: string }[] } } | { kind: 'guides' }) & { athleteId?: string | null };

async function fetchCards(req: Req, refresh = false): Promise<AICard[]> {
  if (!sb) return [];
  const { data, error } = await sb.functions.invoke('proven-cards', { body: { ...req, refresh } });
  if (error) {
    let msg = error.message;
    try { const ctx = (error as { context?: Response }).context; if (ctx) msg = (await ctx.json()).error ?? msg; } catch { /* keep */ }
    throw new Error(msg);
  }
  return (data?.cards ?? []) as AICard[];
}

export function useCards(req: Req | null) {
  const [cards, setCards] = useState<AICard[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sig = req ? JSON.stringify(req.kind === 'workout' ? [req.athleteId, req.week, req.sessionKey] : [req.athleteId, 'g']) : '';
  const load = async (refresh = false) => {
    if (!req) return;
    setBusy(true); setErr(null);
    try { setCards(await fetchCards(req, refresh)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [sig]);
  return { cards, err, busy, reload: () => load(true) };
}

/** Full card: title, muscle map, then WHY / WHAT / HOW. */
export function CardView({ c, compact = false }: { c: AICard; compact?: boolean }) {
  const [tab, setTab] = useState<'why' | 'what' | 'how'>('why');
  const fault = c.fault_key ? FAULT_MUSCLES[c.fault_key] : null;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="flex items-center gap-2">
          <span className={`text-[10px] font-bold tracking-wider uppercase ${c.kind === 'guide' ? 'text-orange-300' : 'text-[#FF9A4A]'}`}>{c.kind === 'guide' ? 'Training guide' : 'Workout card'}</span>
          {fault && <span className="text-[10px] text-[#8A9AB5] truncate">· {fault.name}</span>}
        </div>
        <div className="text-base font-bold leading-tight mt-0.5">{c.title}</div>
        <div className="text-xs text-zinc-400 mt-0.5">{c.subtitle}</div>
      </div>
      {/* The test maps are male artwork: shown only for a male athlete until the female set exists. */}
      {c.map_key && c.art === 'male' && <DrillMap mapKey={c.map_key} phase={c.map_phase} />}
      {groupsFor(c.target_muscles, c.support_muscles).length > 0
        ? <GroupTiles groups={groupsFor(c.target_muscles, c.support_muscles)} />
        : <MuscleMap target={c.target_muscles} support={c.support_muscles} height={compact ? 150 : 190} />}
      <div className="flex p-1 rounded-lg bg-[#111E33] border border-[#1C2A42]">
        {(['why', 'what', 'how'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)}
            className={`flex-1 h-9 rounded-md text-xs font-bold tracking-wider ${tab === t ? 'bg-proven text-white' : 'text-zinc-400'}`}>{t.toUpperCase()}</button>
        ))}
      </div>
      {tab === 'why' && <p className="text-sm text-zinc-200 leading-relaxed">{c.why}</p>}
      {tab === 'what' && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-zinc-200 leading-relaxed">{c.what}</p>
          {c.feel && <p className="text-xs text-[#FF9A4A]"><span className="text-[#8A9AB5]">Should feel: </span>{c.feel}</p>}
        </div>
      )}
      {tab === 'how' && (
        <div className="flex flex-col gap-2">
          <ol className="flex flex-col gap-1.5">
            {c.how.map((s, i) => (
              <li key={i} className="flex gap-2 text-sm text-zinc-200">
                <span className="shrink-0 w-5 h-5 rounded-full bg-proven/20 text-[#FF9A4A] text-[11px] font-bold grid place-items-center">{i + 1}</span>
                <span>{s.replace(/^\d+[.)]\s*/, '')}</span>
              </li>
            ))}
          </ol>
          {c.cues.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {c.cues.map((q) => <span key={q} className="text-xs px-2.5 py-1 rounded-full bg-proven/15 text-sky-200 font-semibold">“{q}”</span>)}
            </div>
          )}
          {c.mistakes && c.mistakes.length > 0 && (
            <div className="text-xs text-orange-300/90">
              <Label>Watch out for</Label>
              {c.mistakes.map((m) => <div key={m}>• {m}</div>)}
            </div>
          )}
          {c.progression && <div className="text-[11px] text-[#8A9AB5]">Next level: {c.progression}</div>}
        </div>
      )}
      {c.drills && c.drills.length > 0 && (
        <div className="flex flex-col gap-1">
          <Label>Drills for this</Label>
          <div className="flex flex-wrap gap-1.5">
            {c.drills.map((d) => <span key={d} className="text-xs px-2.5 py-1 rounded-full border border-[#2A3A56] text-zinc-200">{d}</span>)}
          </div>
          <div className="text-[10px] text-zinc-600">Your coach decides which ones go in your program.</div>
        </div>
      )}
      {c.check && <div className="text-xs text-zinc-400 border-t border-[#1C2A42] pt-2">✦ {c.check}</div>}
      {c.sources && c.sources.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {c.sources.map((s, i) => s.url
            ? <a key={i} href={s.url} target="_blank" rel="noreferrer" className="text-[10px] px-2 py-0.5 rounded-full bg-[#111E33] text-[#FF9A4A] truncate max-w-[220px]">{s.title}</a>
            : <span key={i} className="text-[10px] px-2 py-0.5 rounded-full bg-[#111E33] text-zinc-400 truncate max-w-[220px]">{s.title}</span>)}
        </div>
      )}
    </div>
  );
}

/** Training guides (one per limiter), for My path. */
export function GuideCards({ athleteId }: { athleteId?: string | null }) {
  const { cards, err, busy, reload } = useCards({ kind: 'guides', athleteId });
  const [open, setOpen] = useState(0);
  if (busy && !cards) return <Card className="text-xs text-[#FF9A4A] animate-pulse">PROVEN Coach is writing your training guides…</Card>;
  if (err) return <Card className="text-xs text-orange-400">{err}</Card>;
  if (!cards?.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline">
        <Label>My training guides</Label>
        <button type="button" onClick={() => void reload()} className="ml-auto text-[10px] text-[#8A9AB5]">{busy ? 'Rewriting…' : 'Rewrite'}</button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
        {cards.map((c, i) => (
          <button key={c.key} type="button" onClick={() => setOpen(i)}
            className={`shrink-0 h-8 px-3 rounded-full text-xs border ${open === i ? 'border-orange-400 text-orange-200 bg-orange-500/10' : 'border-[#1C2A42] text-zinc-400'}`}>{c.title}</button>
        ))}
      </div>
      {cards[open] && <Card><CardView c={cards[open]} /></Card>}
    </div>
  );
}
