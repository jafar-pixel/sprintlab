// Side by side: an earlier and a later clip of the same drill, played in sync,
// with the analysis numbers and the change between them.

import { useEffect, useMemo, useRef, useState } from 'react';
import { analysesFor, drillName, listVideos, loadPose, usePrescribed } from './api';
import type { PoseTrack } from './pose';
import type { Analysis, Me, Video } from './api';
import { compareMeasurements } from './metrics';
import { BLUE, Btn, Card, Clip, Label, ORANGE, fmtDate } from './ui';

export function Compare({ me, seed }: { me: Me; seed: Video | null }) {
  const prescribed = usePrescribed(me.athlete?.id);
  const [pool, setPool] = useState<Video[]>([]);
  const [an, setAn] = useState<Record<string, Analysis>>({});
  const [drill, setDrill] = useState<string | null>(seed?.drill ?? null);
  const [aId, setAId] = useState<string | null>(null);
  const [bId, setBId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [mine, pub] = await Promise.all([listVideos(me, 'mine'), listVideos(me, 'public')]);
      const shared = me.role === 'athlete' ? [] : await listVideos(me, 'shared');
      const all = [...new Map([...mine, ...shared, ...pub].map((v) => [v.id, v])).values()];
      const a = await analysesFor(all.map((v) => v.id));
      if (!live) return;
      setPool(all);
      setAn(a);
    })().catch(() => {});
    return () => { live = false; };
  }, [me]);

  const drills = useMemo(() => {
    const c: Record<string, number> = {};
    for (const v of pool) if (v.drill) c[v.drill] = (c[v.drill] ?? 0) + 1;
    return Object.entries(c).sort((x, y) => y[1] - x[1]).map(([k]) => k);
  }, [pool]);
  const d = drill ?? drills[0] ?? null;
  // Oldest first, so "before" is on the left.
  const clips = pool.filter((v) => v.drill === d).sort((x, y) => (x.recorded_on ?? x.created_at).localeCompare(y.recorded_on ?? y.created_at));

  // Default pair: first and latest; a clip picked in the library becomes "after".
  useEffect(() => {
    if (!clips.length) { setAId(null); setBId(null); return; }
    const seedIn = seed && clips.find((c) => c.id === seed.id);
    setBId(seedIn ? seedIn.id : clips[clips.length - 1].id);
    setAId(clips[0].id === (seedIn?.id ?? clips[clips.length - 1].id) && clips.length > 1 ? clips[1].id : clips[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, pool.length]);

  const A = clips.find((c) => c.id === aId) ?? null;
  const B = clips.find((c) => c.id === bId) ?? null;
  const rows = compareMeasurements(A ? an[A.id]?.measurements : null, B ? an[B.id]?.measurements : null);

  if (!pool.length) return <Card className="text-sm text-zinc-400">Record the same drill twice to compare your progress.</Card>;

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <Label>Drill</Label>
        <select value={d ?? ''} onChange={(e) => setDrill(e.target.value)} className="h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm">
          {drills.map((k) => <option key={k} value={k}>{drillName(k, prescribed)} ({pool.filter((v) => v.drill === k).length})</option>)}
        </select>
      </label>
      {clips.length < 2 ? (
        <Card className="text-sm text-zinc-400">Only one clip of this drill so far. Record it again to see your progress.</Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Pick label="Before" clips={clips} value={aId} onChange={setAId} me={me} />
            <Pick label="After" clips={clips} value={bId} onChange={setBId} me={me} />
          </div>
          {A && B && <SyncPlayer a={A} b={B} />}
          <Card className="flex flex-col gap-1">
            <Label>What changed</Label>
            {!rows.length && (
              <div className="text-xs text-[#8A9AB5]">
                Numbers appear once both clips are analysed{[A, B].some((v) => v && !an[v.id]) ? ' (one is still waiting for analysis)' : ''}.
              </div>
            )}
            <table className="w-full text-xs">
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-t border-[#1C2A42]">
                    <td className="py-1.5 text-zinc-400">{r.label}</td>
                    <td className="text-right tabular-nums text-[#8A9AB5]">{r.a ?? '—'}</td>
                    <td className="text-right tabular-nums text-zinc-100">{r.b ?? '—'}</td>
                    <td className="text-right tabular-nums w-20" style={{ color: r.tone === 'better' ? BLUE : r.tone === 'worse' ? ORANGE : '#a1a1aa' }}>
                      {r.delta == null ? '' : `${r.delta > 0 ? '+' : ''}${r.delta}${r.unit ? ` ${r.unit}` : ''}`}{r.tone === 'better' ? ' ▲' : r.tone === 'worse' ? ' ▼' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}

function Pick({ label, clips, value, onChange, me }: { label: string; clips: Video[]; value: string | null; onChange: (id: string) => void; me: Me }) {
  return (
    <label className="flex flex-col gap-1">
      <Label>{label}</Label>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-xs">
        {clips.map((c) => (
          <option key={c.id} value={c.id}>
            {fmtDate(c.recorded_on ?? c.created_at)}{c.uploaded_by !== me.profileId && c.library === 'public' ? ' · Public' : ''}{c.title ? ` · ${c.title}` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Two clips, one play button, one scrubber. The offset lines up the start of the rep. */
function SyncPlayer({ a, b }: { a: Video; b: Video }) {
  const [ta, setTa] = useState<PoseTrack | null>(null);
  const [tb, setTb] = useState<PoseTrack | null>(null);
  useEffect(() => { void loadPose(a.id).then(setTa); }, [a.id]);
  useEffect(() => { void loadPose(b.id).then(setTb); }, [b.id]);
  const va = useRef<HTMLVideoElement>(null);
  const vb = useRef<HTMLVideoElement>(null);
  const [dur, setDur] = useState({ a: 0, b: 0 });
  const [t, setT] = useState(0);
  const [offset, setOffset] = useState(0); // seconds: b = a + offset
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const len = Math.max(0.01, Math.min(dur.a, dur.b - offset > 0 ? dur.b - offset : dur.b));

  const seek = (x: number) => {
    setT(x);
    if (va.current) va.current.currentTime = x;
    if (vb.current) vb.current.currentTime = Math.max(0, x + offset);
  };
  useEffect(() => { seek(t); /* re-align when the offset changes */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offset]);
  useEffect(() => {
    for (const v of [va.current, vb.current]) if (v) v.playbackRate = rate;
  }, [rate]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const A = va.current, B = vb.current;
      if (A && B) {
        if (A.currentTime >= len - 0.02 || A.ended) { A.pause(); B.pause(); setPlaying(false); return; }
        const want = A.currentTime + offset;
        if (Math.abs(B.currentTime - want) > 0.08) B.currentTime = Math.max(0, want);
        setT(A.currentTime);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, offset, len]);

  const toggle = () => {
    const A = va.current, B = vb.current;
    if (!A || !B) return;
    if (playing) { A.pause(); B.pause(); setPlaying(false); return; }
    if (A.currentTime >= len - 0.05) seek(0);
    void A.play(); void B.play();
    setPlaying(true);
  };

  return (
    <Card className="p-2 flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-1.5">
        <div className="flex flex-col gap-1">
          <Clip path={a.storage_path} track={ta} controls={false} videoRef={va} onLoaded={(x) => setDur((d) => ({ ...d, a: x }))} className="w-full aspect-[3/4] rounded-md" />
          <div className="text-[10px] text-[#8A9AB5] text-center">{fmtDate(a.recorded_on ?? a.created_at)}</div>
        </div>
        <div className="flex flex-col gap-1">
          <Clip path={b.storage_path} track={tb} controls={false} videoRef={vb} onLoaded={(x) => setDur((d) => ({ ...d, b: x }))} className="w-full aspect-[3/4] rounded-md ring-1 ring-proven/60" />
          <div className="text-[10px] text-[#FF9A4A] text-center">{fmtDate(b.recorded_on ?? b.created_at)}</div>
        </div>
      </div>
      <input type="range" min={0} max={len} step={0.01} value={Math.min(t, len)} onChange={(e) => { if (playing) toggle(); seek(+e.target.value); }} className="w-full accent-[#2D7BFF]" />
      <div className="flex items-center gap-2">
        <Btn onClick={toggle} className="w-24">{playing ? 'Pause' : 'Play'}</Btn>
        <Btn kind="ghost" className="h-11 px-3 text-xs" onClick={() => setRate(rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1)}>{rate}×</Btn>
        <div className="ml-auto flex items-center gap-1 text-[11px] text-zinc-400">
          <span>Line up</span>
          <Btn kind="ghost" className="h-9 px-2 text-xs" onClick={() => setOffset((o) => +(o - 0.05).toFixed(2))}>−</Btn>
          <span className="tabular-nums w-12 text-center">{offset >= 0 ? '+' : ''}{offset.toFixed(2)}s</span>
          <Btn kind="ghost" className="h-9 px-2 text-xs" onClick={() => setOffset((o) => +(o + 0.05).toFixed(2))}>+</Btn>
        </div>
      </div>
      <div className="text-[10px] text-zinc-600">Pause both on the same moment (e.g. first foot strike), then use Line up so the right clip matches.</div>
    </Card>
  );
}
