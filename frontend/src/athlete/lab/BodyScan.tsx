// The hologram body: one side at a time, turns by swipe, arrows or the side chips. Tap a muscle to pick it.
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { centreHalf, hitAt, LABEL_COLOR, loadSide, paintSide, SIDES } from './scan';
import type { Lit, ScanData, Side, SideAssets } from './scan';

const SIDE_WORD: Record<Side, string> = { front: 'Front', right: 'Right', back: 'Back', left: 'Left' };

export function BodyScan({ data, lit, side, onSide, onPick, labels, height = 460 }: {
  data: ScanData; lit: Map<number, Lit>; side: Side; onSide: (s: Side) => void; onPick: (muscle: number) => void;
  /** muscles to label on the body (both sides of the figure) */ labels: number[]; height?: number;
}) {
  const [v, setV] = useState<SideAssets | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [hover, setHover] = useState(-1);
  const [spin, setSpin] = useState<'l' | 'r' | null>(null);
  const base = useRef<HTMLCanvasElement>(null), high = useRef<HTMLCanvasElement>(null), sel = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; moved: boolean } | null>(null);
  const outer = useRef<HTMLDivElement>(null);
  const [outerW, setOuterW] = useState(0);
  const [mouse, setMouse] = useState(false);
  useEffect(() => {
    const el = outer.current; if (!el) return;
    const ro = new ResizeObserver(() => setOuterW(el.clientWidth)); ro.observe(el); setOuterW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => { let on = true; setV(null); loadSide(side).then((s) => on && setV(s)).catch((e) => on && setErr((e as Error).message)); return () => { on = false; }; }, [side]);
  useEffect(() => { if (v && base.current && high.current && sel.current) paintSide(v, lit, base.current, high.current, sel.current, hover); }, [v, lit, hover]);
  useEffect(() => { SIDES.forEach((s) => void loadSide(s).catch(() => undefined)); }, []);

  const turn = (d: 1 | -1) => { const i = SIDES.indexOf(side); setSpin(d > 0 ? 'l' : 'r'); onSide(SIDES[(i + d + 4) % 4]); setTimeout(() => setSpin(null), 380); };
  const at = (e: React.PointerEvent) => { if (!v || !box.current) return -1; const r = box.current.getBoundingClientRect(); return hitAt(v, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };

  const w = v?.w ?? data.dims[side][0], h = v?.h ?? data.dims[side][1];
  const k = h / height; // canvas units per screen px
  const boxW = (height * w) / h;
  const room = outerW ? Math.max(0, (outerW - boxW) / 2 - 18) : 1e4; // screen px beside the body for labels
  const fs = height < 420 ? 13 : 15;
  // Labels: each muscle goes to the half it is on; a muscle on both halves goes to the emptier side.
  const items = v ? labels.filter((i) => v.imgs.has(i)).map((i) => ({ i, l: centreHalf(side, v, i, 'L'), r: centreHalf(side, v, i, 'R') }))
    .filter((x) => x.l || x.r).sort((a, b) => (a.l ?? a.r)![1] - (b.l ?? b.r)![1]).slice(0, 10) : [];
  const ys: Record<'L' | 'R', number[]> = { L: [], R: [] }, cnt = { L: 0, R: 0 };
  const calls = items.map((it) => {
    const half: 'L' | 'R' = it.l && it.r ? (cnt.L <= cnt.R ? 'L' : 'R') : it.l ? 'L' : 'R'; cnt[half]++;
    const c = (half === 'L' ? it.l : it.r)!; let ly = c[1]; const gap = (fs + 8) * k;
    while (ys[half].some((y) => Math.abs(y - ly) < gap)) ly += gap; ys[half].push(ly);
    const name = data.muscles[it.i].n;
    // Not enough room beside the body (phones): pull the label in so it stays on screen.
    const over = Math.max(0, name.length * fs * 0.6 - room) * k;
    return { ...it, half, c, ly, col: LABEL_COLOR(lit.get(it.i)), name, over };
  });

  return (
    <div ref={outer} className="relative flex flex-col items-center select-none">
      <div className="flex rounded-full border border-[#2D7BFF]/40 bg-[#08132e] p-[3px]" role="group" aria-label="Body side">
        {SIDES.map((s) => (
          <button key={s} type="button" aria-pressed={s === side} onClick={() => onSide(s)}
            className={`px-3.5 h-8 rounded-full text-[13px] font-semibold ${s === side ? 'bg-[#2D7BFF]/30 text-white shadow-[inset_0_0_0_1px_#2D7BFF]' : 'text-[#8ea3cf]'}`}>{SIDE_WORD[s]}</button>
        ))}
      </div>
      <div className="relative w-full flex justify-center mt-2" style={{ height }}>
        <button type="button" aria-label="Turn left" onClick={() => turn(-1)} className="absolute left-0 top-6 z-10 w-9 h-9 rounded-full border border-[#2D7BFF]/50 bg-[#050b1a]/80 grid place-items-center text-white"><ChevronLeft className="w-5 h-5" /></button>
        <button type="button" aria-label="Turn right" onClick={() => turn(1)} className="absolute right-0 top-6 z-10 w-9 h-9 rounded-full border border-[#2D7BFF]/50 bg-[#050b1a]/80 grid place-items-center text-white"><ChevronRight className="w-5 h-5" /></button>
        {err ? <div className="self-center text-sm text-orange-400">{err}</div> : (
          <div ref={box} className={`relative h-full cursor-crosshair transition-transform duration-300 ${spin === 'l' ? 'animate-[scanspinl_.38s_ease]' : spin === 'r' ? 'animate-[scanspinr_.38s_ease]' : ''}`}
            style={{ aspectRatio: `${w}/${h}`, filter: 'drop-shadow(0 0 18px rgba(45,123,255,.35))' }}
            onPointerDown={(e) => { swipe.current = { x: e.clientX, moved: false }; }}
            onPointerMove={(e) => { setMouse(e.pointerType === 'mouse'); const m = e.pointerType === 'mouse' ? at(e) : -1; if (m !== hover) setHover(m); if (swipe.current && Math.abs(e.clientX - swipe.current.x) > 40 && !swipe.current.moved) { swipe.current.moved = true; turn(e.clientX < swipe.current.x ? 1 : -1); } }}
            onPointerLeave={() => setHover(-1)}
            onPointerUp={(e) => { const s = swipe.current; swipe.current = null; if (s?.moved) return; const m = at(e); if (m >= 0) onPick(m); }}>
            {!v && <div className="absolute inset-0 grid place-items-center text-[13px] text-[#8ea3cf]">Loading the body scan…</div>}
            <canvas ref={base} className="absolute inset-0 w-full h-full" />
            <canvas ref={high} className="absolute inset-0 w-full h-full" />
            <canvas ref={sel} className="absolute inset-0 w-full h-full" />
            <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
              {calls.map((c) => {
                const left = c.half === 'L', lx = left ? -14 * k + c.over : w + 14 * k - c.over;
                return (
                  <g key={c.i} style={{ filter: `drop-shadow(0 0 4px ${c.col})` }}>
                    <polyline points={`${c.c[0]},${c.c[1]} ${left ? -6 * k : w + 6 * k},${c.ly} ${lx},${c.ly}`} fill="none" stroke={c.col} strokeWidth={1.6 * k} opacity={0.9} />
                    <circle cx={c.c[0]} cy={c.c[1]} r={4 * k} fill={c.col} />
                    <text x={lx} y={c.ly - 5 * k} fill={c.col} fontSize={fs * k} fontWeight={700} fontFamily="Space Grotesk, Inter, sans-serif" textAnchor={left ? 'end' : 'start'} stroke="#050b1a" strokeWidth={3 * k} paintOrder="stroke">{c.name}</text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>
      {mouse && hover >= 0 && <div className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#050b1a]/90 border border-[#2D7BFF]/40 px-3 py-1 text-[12px] text-white pointer-events-none">{data.muscles[hover].n} <span className="text-[#8ea3cf]">· {data.muscles[hover].sci}</span></div>}
    </div>
  );
}
